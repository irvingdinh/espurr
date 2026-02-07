import { Module } from '@nestjs/common';

import { CoreModule } from '../core/core.module';
import { services } from './services';

@Module({
  imports: [CoreModule],
  providers: [...services],
})
export class ChatModule {}
