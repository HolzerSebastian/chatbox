using System.Management.Automation.Language;
using System.Text.RegularExpressions;

// Interpret only bounded syntax, never execute PowerShell to discover permissions.
static class PowerShellCommandPlanning
{
    internal static string MapScopedFileLiteral(string source, string original, string staged)
    {
        var script = Parser.ParseInput(source, out _, out var errors);
        if (errors.Length != 0) throw new ConfinementScopeRefusedException("invalid_scoped_file_command");
        var matches = script.FindAll(node => node is StringConstantExpressionAst text &&
            text.Value.Replace('/', '\\').Equals(original, StringComparison.OrdinalIgnoreCase),
            searchNestedScriptBlocks: true).OrderByDescending(node => node.Extent.StartOffset).ToArray();
        if (matches.Length == 0) throw new ConfinementScopeRefusedException("scoped_file_literal_missing");
        var literal = "'" + staged.Replace("'", "''", StringComparison.Ordinal) + "'";
        foreach (var match in matches)
            source = source.Remove(match.Extent.StartOffset, match.Extent.EndOffset - match.Extent.StartOffset)
                .Insert(match.Extent.StartOffset, literal);
        return source;
    }

    internal static string DispatchNativeStatements(string source, bool bundledNode)
    {
        var ast = Parser.ParseInput(source, out _, out var errors);
        if (errors.Length != 0) return source;
        var statements = ast.FindAll(node => node is PipelineAst, searchNestedScriptBlocks: true)
            .Cast<PipelineAst>()
            .Where(pipeline => !pipeline.Background && pipeline.Parent is NamedBlockAst or StatementBlockAst &&
                pipeline.PipelineElements.Count == 1 && pipeline.PipelineElements[0] is CommandAst command &&
                command.InvocationOperator is TokenKind.Ampersand or TokenKind.Unknown && command.Redirections.Count == 0 &&
                command.GetCommandName() is { } executable &&
                (command.InvocationOperator == TokenKind.Ampersand && IsManagedChild(executable) ||
                    bundledNode && executable.Equals("node", StringComparison.OrdinalIgnoreCase)))
            .OrderByDescending(pipeline => pipeline.Extent.StartOffset).ToArray();
        if (statements.Length == 0) return source;
        foreach (var statement in statements)
        {
            int offset = statement.Extent.StartOffset;
            if (source[offset] == '&') source = source.Remove(offset, 1);
            source = source.Insert(offset, "Invoke-KidChatManagedChild ");
        }
        return ManagedChildFunction + "\n" + source;
    }

    private static bool IsManagedChild(string executable) =>
        executable.Equals("powershell.exe", StringComparison.OrdinalIgnoreCase) ||
        Path.IsPathFullyQualified(executable) && Path.GetPathRoot(executable) is { Length: 3 } &&
        Path.GetFileName(executable).Equals("python.exe", StringComparison.OrdinalIgnoreCase);

    // Windows PowerShell can classify an executable as a document when it cannot
    // inspect the host file. Create the process within MXC and stream both pipes.
    private const string ManagedChildFunction = """
        function Invoke-KidChatManagedChild {
          $executable = [string]$args[0]
          $runAsNode = $executable -ieq 'node'
          if ($executable -ieq 'powershell.exe') {
            $executable = [IO.Path]::Combine([Environment]::SystemDirectory, 'WindowsPowerShell', 'v1.0', 'powershell.exe')
          }
          if ($runAsNode) { $executable = $env:KID_CHAT_NODE_EXECUTABLE }
          $quoted = for ($i = 1; $i -lt $args.Count; $i++) {
            '"' + ([string]$args[$i] -replace '(\\*)"', '$1$1\"' -replace '(\\+)$', '$1$1') + '"'
          }
          $start = [Diagnostics.ProcessStartInfo]::new($executable)
          $start.Arguments = $quoted -join ' '
          $start.WorkingDirectory = $ExecutionContext.SessionState.Path.CurrentFileSystemLocation.ProviderPath
          $start.UseShellExecute = $false
          if ($runAsNode) { $start.EnvironmentVariables['ELECTRON_RUN_AS_NODE'] = '1' }
          $start.RedirectStandardOutput = $start.RedirectStandardError = $true
          $child = [Diagnostics.Process]::Start($start)
          try {
            $output = $child.StandardOutput.BaseStream.CopyToAsync([Console]::OpenStandardOutput())
            $errors = $child.StandardError.BaseStream.CopyToAsync([Console]::OpenStandardError())
            $child.WaitForExit()
            [void]$output.GetAwaiter().GetResult()
            [void]$errors.GetAwaiter().GetResult()
            $global:LASTEXITCODE = $child.ExitCode
          } finally { $child.Dispose() }
        }
        """;

    public static object Classify(string source, string cwd, string? temporaryDirectory)
    {
        var ast = Parser.ParseInput(source, out _, out var errors);
        var operations = new List<object>();
        var variables = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var commandNames = ast.FindAll(a => a is CommandAst, true).Cast<CommandAst>()
            .Select(c => c.GetCommandName()?.ToLowerInvariant()).ToArray();
        var destructive = commandNames.Any(name => name is "remove-item" or "rm" or "del" or "erase" or "rd" or "rmdir");
        object Unknown() => commandNames.Contains("node")
            ? new { unknown = true, destructive, usesBundledNode = true, operations = new List<object>() }
            : new { unknown = true, destructive, operations = new List<object>() };

        string? Value(Ast value)
        {
            if (value is StringConstantExpressionAst text) return text.Value;
            if (value is ConstantExpressionAst constant) return constant.Value?.ToString();
            if (value is VariableExpressionAst variable)
            {
                var name = variable.VariablePath.UserPath;
                if (name.Equals("env:TEMP", StringComparison.OrdinalIgnoreCase) || name.Equals("env:TMP", StringComparison.OrdinalIgnoreCase))
                    return temporaryDirectory;
                return variables.GetValueOrDefault(name);
            }
            if (value is ExpandableStringExpressionAst expanded)
            {
                // Only plain variable interpolation; subexpressions/methods are unknown.
                if (expanded.Extent.Text.Contains('`') || expanded.NestedExpressions.Any(e => e is not VariableExpressionAst)) return null;
                var replacements = new Dictionary<string, string>(StringComparer.Ordinal);
                foreach (var expression in expanded.NestedExpressions)
                {
                    var replacement = Value(expression);
                    if (replacement is null) return null;
                    replacements[expression.Extent.Text] = replacement;
                }
                if (replacements.Count == 0) return expanded.Value;
                // Substitute once: replacement text must never be interpreted as another
                // variable, and $p must not match the prefix of $path.
                var pattern = string.Join("|", replacements.Keys.OrderByDescending(k => k.Length)
                    .Select(k => Regex.Escape(k) + (k.EndsWith('}') ? "" : "(?![a-zA-Z0-9_])")));
                return Regex.Replace(expanded.Value, pattern, match => replacements[match.Value]);
            }
            if (value is CommandExpressionAst expressionAst && expressionAst.Redirections.Count == 0) return Value(expressionAst.Expression);
            if (value is PipelineAst pipeline && pipeline.PipelineElements.Count == 1 && !pipeline.Background)
            {
                if (pipeline.PipelineElements[0] is CommandAst join && join.GetCommandName()?.Equals("Join-Path", StringComparison.OrdinalIgnoreCase) == true)
                {
                    var arguments = Arguments(join, ["path", "childpath"], []);
                    if (arguments is null) return null;
                    var parent = arguments.GetValueOrDefault("path") ?? arguments.GetValueOrDefault("0");
                    var child = arguments.GetValueOrDefault("childpath") ?? arguments.GetValueOrDefault("1");
                    if (parent is null || child is null || arguments.Count != 2) return null;
                    return Path.Combine(parent, child);
                }
                return Value(pipeline.PipelineElements[0]);
            }
            return null;
        }
        Dictionary<string, string>? Arguments(CommandAst command, string[] named, string[] switches)
        {
            if (command.InvocationOperator != TokenKind.Unknown || command.Redirections.Count != 0 || command.CommandElements[0] is not StringConstantExpressionAst)
                return null;
            var result = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            int positional = 0;
            for (int i = 1; i < command.CommandElements.Count; i++)
            {
                var element = command.CommandElements[i];
                string key;
                if (element is CommandParameterAst parameter)
                {
                    key = parameter.ParameterName.ToLowerInvariant();
                    if (parameter.Argument is not null) return null;
                    if (switches.Contains(key)) { if (!result.TryAdd(key, "true")) return null; continue; }
                    if (!named.Contains(key) || ++i >= command.CommandElements.Count) return null;
                    element = command.CommandElements[i];
                }
                else key = (positional++).ToString();
                var resolved = Value(element);
                if (resolved is null || !result.TryAdd(key, resolved)) return null;
            }
            return result;
        }
        if (errors.Length != 0 || ast.ParamBlock is not null || ast.BeginBlock is not null || ast.ProcessBlock is not null || ast.CleanBlock is not null || ast.DynamicParamBlock is not null || ast.EndBlock is null || ast.EndBlock.Traps?.Count > 0)
            return Unknown();
        foreach (var statement in ast.EndBlock.Statements)
        {
            if (statement is AssignmentStatementAst assignment)
            {
                if (assignment.Operator != TokenKind.Equals || assignment.Left is not VariableExpressionAst variable ||
                    !Regex.IsMatch(variable.VariablePath.UserPath, "^[a-zA-Z_][a-zA-Z0-9_]*$")) return Unknown();
                var resolved = Value(assignment.Right);
                if (resolved is null) return Unknown();
                variables[variable.VariablePath.UserPath] = resolved;
                continue;
            }
            if (statement is not PipelineAst pipeline || pipeline.Background || pipeline.PipelineElements.Count != 1 || pipeline.PipelineElements[0] is not CommandAst command)
                return Unknown();
            var name = command.GetCommandName()?.ToLowerInvariant();
            if (name == "write-output")
            {
                if (Arguments(command, ["inputobject"], ["noenumerate"]) is null) return Unknown();
                continue;
            }
            if (name == "start-sleep")
            {
                var delay = Arguments(command, ["seconds", "milliseconds"], []);
                if (delay?.Count != 1 || !int.TryParse(delay.Values.Single(), out var duration) || duration < 0)
                    return Unknown();
                continue;
            }
            if (name is "copy-item" or "move-item")
            {
                var copy = Arguments(command, ["path", "literalpath", "destination"], ["force"]);
                if (copy is null || copy.ContainsKey("path") && copy.ContainsKey("literalpath")) return Unknown();
                var sourcePath = copy.GetValueOrDefault("literalpath") ?? copy.GetValueOrDefault("path") ?? copy.GetValueOrDefault("0");
                var destination = copy.GetValueOrDefault("destination") ?? copy.GetValueOrDefault("1");
                if (sourcePath is null || destination is null || sourcePath.IndexOfAny(['*', '?', '[', ']']) >= 0 ||
                    destination.IndexOfAny(['*', '?', '[', ']']) >= 0 || copy.Keys.Count(k => int.TryParse(k, out _)) > 2)
                    return Unknown();
                operations.Add(new { operation = "read", path = Path.GetFullPath(sourcePath, cwd) });
                operations.Add(new { operation = "write", path = Path.GetFullPath(destination, cwd) });
                continue;
            }
            var operation = name is "set-content" or "add-content" ? "write" : name is "get-content" or "get-childitem" ? "read" : null;
            if (operation is null) return Unknown();
            var arguments = Arguments(command,
                operation == "write" ? ["path", "literalpath", "value", "encoding"] : ["path", "literalpath", "totalcount", "tail", "encoding"],
                operation == "write" ? ["nonewline"] : ["raw", "recurse", "force"]);
            if (arguments is null || arguments.ContainsKey("path") && arguments.ContainsKey("literalpath")) return Unknown();
            var target = arguments.GetValueOrDefault("literalpath") ?? arguments.GetValueOrDefault("path") ?? arguments.GetValueOrDefault("0") ?? (name == "get-childitem" ? cwd : null);
            if (target is null || target.IndexOfAny(['*', '?', '[', ']']) >= 0 || arguments.Keys.Count(k => int.TryParse(k, out _)) > (operation == "write" ? 2 : 1)) return Unknown();
            operations.Add(new { operation, path = Path.GetFullPath(target, cwd) });
        }
        return new { unknown = operations.Count == 0, destructive, operations };
    }
}
