import { Body, Controller, Get, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { Hex } from 'viem';
import {
  cancelOrderSchema,
  createOrderSchema,
  listOrdersSchema,
  orderUidSchema,
  type CancelOrderInput,
  type CreateOrderInput,
  type ListOrdersInput,
} from './orders.schemas.js';
import { OrdersService, toOrderDto } from './orders.service.js';

@Controller('api/v1/orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  /** 201 for a new order, 200 when the same signed order was already accepted. */
  @Post()
  async create(@Body({ schema: createOrderSchema }) body: CreateOrderInput, @Res({ passthrough: true }) res: Response) {
    const { uid, created } = await this.orders.create(body);
    res.status(created ? 201 : 200);
    return { uid };
  }

  @Get()
  async list(@Query({ schema: listOrdersSchema }) query: ListOrdersInput) {
    const { orders, nextCursor } = await this.orders.list(query);
    return { orders: orders.map(toOrderDto), nextCursor };
  }

  @Get(':uid')
  async get(@Param('uid', { schema: orderUidSchema }) uid: Hex) {
    return toOrderDto(await this.orders.get(uid));
  }

  @Post(':uid/cancel')
  @HttpCode(200)
  async cancel(@Param('uid', { schema: orderUidSchema }) uid: Hex, @Body({ schema: cancelOrderSchema }) body: CancelOrderInput) {
    return toOrderDto(await this.orders.cancel(uid, body));
  }
}
