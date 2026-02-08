import { Module } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';

import { ChatModule } from './chat/chat.module';
import { CoreModule } from './core/core.module';
import { EventModule } from './event/event.module';
import { FilesystemModule } from './filesystem/filesystem.module';

@Module({
  imports: [
    ChatModule,
    CoreModule,
    EventModule,
    FilesystemModule,
    ServeStaticModule.forRoot({
      rootPath: join(__dirname, 'public'),
      exclude: ['/api{/*path}'],
    }),
  ],
})
export class AppModule {}
