export interface CharacterLook {
  shape: number;
  colour: number;
  face: number;
}

export interface SavedCharacter {
  email: string;
  look: CharacterLook | null;
  picture: string | null;
}

export interface UploadedPicture {
  picture: string;
}

export interface CharacterBody {
  look: CharacterLook | null;
}
