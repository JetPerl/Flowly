export interface TagDto {
  id: number;
  name: string;
  color: string | null;
  icon?: string | null;
  sortOrder?: number | null;
  isSystem?: boolean;
  isCustomized?: boolean;
  isHidden?: boolean;
}

export interface TagCreateRequest {
  name: string;
  color?: string | null;
  icon?: string | null;
  sortOrder?: number | null;
}

export interface TagUpdateRequest {
  name?: string | null;
  color?: string | null;
  icon?: string | null;
  sortOrder?: number | null;
  isHidden?: boolean | null;
}
