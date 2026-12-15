import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { apiError } from '../common/api-docs.js';

export function configureSwagger(app: NestExpressApplication) {
  const docs = new DocumentBuilder()
    .setTitle('IntentMesh API')
    .setDescription('GPv2 orderbook. Send uint256 amounts as decimal strings. Use x-correlation-id to trace requests.')
    .setVersion('1')
    .addGlobalResponse(
      { status: 429, description: 'Rate limit exceeded', standardSchema: apiError },
      { status: 500, description: 'Internal error', standardSchema: apiError },
    )
    .build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, docs));
}
