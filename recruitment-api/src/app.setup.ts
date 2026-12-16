import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { API_KEY_HEADER } from './common/api-key.guard.js';

// Settings that cannot be declared in a module, shared with the tests.
export function configureApp(app: INestApplication): void {
  app.useLogger(app.get(Logger));

  const config = new DocumentBuilder()
    .setTitle('Recruitment API')
    .addApiKey(
      { type: 'apiKey', in: 'header', name: API_KEY_HEADER },
      API_KEY_HEADER,
    )
    .addSecurityRequirements(API_KEY_HEADER)
    .build();
  SwaggerModule.setup('docs', app, () =>
    SwaggerModule.createDocument(app, config),
  );
}
