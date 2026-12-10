import { createHmac, timingSafeEqual } from 'node:crypto';

export interface MomoNotification {
  partnerCode: string;
  orderId: string;
  requestId: string;
  amount: number;
  orderInfo: string;
  orderType: string;
  transId: number;
  resultCode: number;
  message: string;
  payType: string;
  responseTime: number;
  extraData: string;
  signature: string;
}

export function signMomoCreateRequest(
  accessKey: string,
  secretKey: string,
  fields: {
    amount: number;
    extraData: string;
    ipnUrl: string;
    orderId: string;
    orderInfo: string;
    partnerCode: string;
    redirectUrl: string;
    requestId: string;
    requestType: string;
  },
): string {
  const raw = [
    `accessKey=${accessKey}`,
    `amount=${fields.amount}`,
    `extraData=${fields.extraData}`,
    `ipnUrl=${fields.ipnUrl}`,
    `orderId=${fields.orderId}`,
    `orderInfo=${fields.orderInfo}`,
    `partnerCode=${fields.partnerCode}`,
    `redirectUrl=${fields.redirectUrl}`,
    `requestId=${fields.requestId}`,
    `requestType=${fields.requestType}`,
  ].join('&');
  return createHmac('sha256', secretKey).update(raw).digest('hex');
}

export function signMomoNotification(
  accessKey: string,
  secretKey: string,
  notification: Omit<MomoNotification, 'signature'>,
): string {
  const raw = [
    `accessKey=${accessKey}`,
    `amount=${notification.amount}`,
    `extraData=${notification.extraData}`,
    `message=${notification.message}`,
    `orderId=${notification.orderId}`,
    `orderInfo=${notification.orderInfo}`,
    `orderType=${notification.orderType}`,
    `partnerCode=${notification.partnerCode}`,
    `payType=${notification.payType}`,
    `requestId=${notification.requestId}`,
    `responseTime=${notification.responseTime}`,
    `resultCode=${notification.resultCode}`,
    `transId=${notification.transId}`,
  ].join('&');
  return createHmac('sha256', secretKey).update(raw).digest('hex');
}

export function verifyMomoNotificationSignature(
  accessKey: string,
  secretKey: string,
  notification: MomoNotification,
): boolean {
  const expected = Buffer.from(
    signMomoNotification(accessKey, secretKey, notification),
    'hex',
  );
  const received = Buffer.from(notification.signature, 'hex');
  return (
    expected.length === received.length && timingSafeEqual(expected, received)
  );
}
