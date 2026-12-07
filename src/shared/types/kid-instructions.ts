export interface PersonalInstructionsFile {
  directory: string
  content: string
  revision: string
}

export interface PersistentInstructions {
  administrator: string | null
  personal: string
}

export type PersonalInstructionsSaveResult =
  | { success: true; file: PersonalInstructionsFile }
  | { success: false; conflict: boolean }
