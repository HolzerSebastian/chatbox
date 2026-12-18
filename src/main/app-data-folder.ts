/** Folder names are independent of the application's display name and identifier. */
export function appDataFolder(isPackaged: boolean): string {
  return isPackaged ? 'KidChat' : 'KidChatDev'
}
