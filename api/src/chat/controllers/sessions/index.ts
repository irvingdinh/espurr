import { CreateController } from './create.controller';
import { IndexController } from './index.controller';
import { MessageController } from './message.controller';
import { StopController } from './stop.controller';
import { StreamController } from './stream.controller';

export const sessionsControllers = [
  CreateController,
  IndexController,
  MessageController,
  StopController,
  StreamController,
];
