import { Body, Controller, Get, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import type { Hex } from 'viem';
import { z } from 'zod';
import { apiError } from '../../../common/api-docs.js';
import { ORDER_STATUSES } from '../domain/order.js';
import {
  cancelOrderSchema,
  createOrderSchema,
  listOrdersSchema,
  orderUidSchema,
  type CancelOrderInput,
  type CreateOrderInput,
  type ListOrdersInput,
} from './orders.schemas.js';
import { CreateOrder } from '../application/create-order.js';
import { CancelOrder } from '../application/cancel-order.js';
import { OrderQueries } from '../application/ports.js';

const uidResponse = z.object({ uid: z.string().describe('56-byte hex order UID') });
const amount = z.string().regex(/^[0-9]+$/);
const orderResponse = uidResponse.extend({
  chainId: z.int(),
  owner: z.string(),
  receiver: z.string(),
  sellToken: z.string(),
  buyToken: z.string(),
  sellAmount: amount,
  buyAmount: amount,
  feeAmount: amount,
  validTo: createOrderSchema.shape.validTo,
  appData: z.string(),
  kind: createOrderSchema.shape.kind,
  partiallyFillable: z.boolean(),
  signingScheme: createOrderSchema.shape.signingScheme,
  status: z.enum(ORDER_STATUSES),
  invalidatedOnchain: z.boolean(),
  executedSellAmount: amount,
  executedBuyAmount: amount,
  executedFeeAmount: amount,
  createdAt: z.iso.datetime(),
});

@ApiTags('Orders')
@ApiBadRequestResponse({ description: 'Invalid order, signature or parameters', standardSchema: apiError })
@Controller('api/v1/orders')
export class OrdersController {
  constructor(
    private readonly createOrder: CreateOrder,
    private readonly cancelOrder: CancelOrder,
    private readonly queries: OrderQueries,
  ) {}

  /** 201 for a new order, 200 when the same signed order was already accepted. */
  @Post()
  @ApiOperation({ summary: 'Submit a signed GPv2 order' })
  @ApiCreatedResponse({ description: 'Order accepted', standardSchema: uidResponse })
  @ApiOkResponse({ description: 'Order already accepted', standardSchema: uidResponse })
  @ApiServiceUnavailableResponse({ description: 'Chain unavailable', standardSchema: apiError })
  async create(@Body({ schema: createOrderSchema }) body: CreateOrderInput, @Res({ passthrough: true }) res: Response) {
    const { uid, created } = await this.createOrder.execute(body);
    res.status(created ? 201 : 200);
    return { uid };
  }

  @Get()
  @ApiOperation({ summary: 'List orders, newest first', description: 'Pass nextCursor as cursor to get the next page.' })
  @ApiOkResponse({ standardSchema: z.object({ orders: z.array(orderResponse), nextCursor: z.string().nullable() }) })
  async list(@Query({ schema: listOrdersSchema }) query: ListOrdersInput) {
    return this.queries.list(query);
  }

  @Get(':uid')
  @ApiOperation({ summary: 'Get an order by UID' })
  @ApiOkResponse({ standardSchema: orderResponse })
  @ApiNotFoundResponse({ description: 'Order not found', standardSchema: apiError })
  async get(@Param('uid', { schema: orderUidSchema }) uid: Hex) {
    return this.queries.get(uid);
  }

  @Post(':uid/cancel')
  @ApiOperation({ summary: 'Cancel an order off-chain', description: 'The owner signs OrderCancellations with orderUids set to [uid].' })
  @ApiOkResponse({ standardSchema: orderResponse })
  @ApiNotFoundResponse({ description: 'Order not found', standardSchema: apiError })
  @ApiConflictResponse({ description: 'Order cannot be cancelled', standardSchema: apiError })
  @HttpCode(200)
  async cancel(@Param('uid', { schema: orderUidSchema }) uid: Hex, @Body({ schema: cancelOrderSchema }) body: CancelOrderInput) {
    return this.cancelOrder.execute(uid, body);
  }
}
