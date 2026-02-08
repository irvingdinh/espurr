import { IsIn, IsOptional, IsString } from 'class-validator';

export const BrowseType = {
  File: 'file',
  Directory: 'directory',
  All: 'all',
} as const;

export type BrowseType = (typeof BrowseType)[keyof typeof BrowseType];

export class BrowseRequestDto {
  @IsOptional()
  @IsString()
  path?: string;

  @IsOptional()
  @IsIn(Object.values(BrowseType))
  type?: BrowseType;
}
