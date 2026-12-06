import { resolveRagSettings } from '../types/settings'

export function escapeContextText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Users edit instructions only; query and retrieved sources are added by the app. */
export function renderRagContext(settings: unknown, context: string, query: string): string {
  const defaults = resolveRagSettings(undefined)
  const template = resolveRagSettings(settings).templatePrompt.trim() || defaults.templatePrompt
  if (template.includes('{{CONTEXT}}') && template.includes('{{QUERY}}')) {
    return template.split('{{CONTEXT}}').join(context).split('{{QUERY}}').join(escapeContextText(query))
  }
  return `${template}\n\n<context>\n${context}\n</context>\n\n<user_query>\n${escapeContextText(query)}\n</user_query>`
}
