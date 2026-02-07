import { IsIn, IsNotEmpty, IsString } from 'class-validator';

import { CliType } from '../types/cli.type';

export class CreateSessionRequestDto {
  @IsNotEmpty()
  @IsIn(Object.values(CliType))
  cliType: CliType;

  @IsNotEmpty()
  @IsString()
  workingDirectory: string;
}
