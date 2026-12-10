import { signPayload, verifySignature } from './mock-signature';

describe('mock payment signature', () => {
  const body = '{"transactionRef":"T1","amount":1000,"result":"success"}';
  it('accepts the right signature (also upper-case hex, Buffer body)', () => {
    const sig = signPayload(body, 's3cret');
    expect(verifySignature(body, sig, 's3cret')).toBe(true);
    expect(
      verifySignature(Buffer.from(body), sig.toUpperCase(), 's3cret'),
    ).toBe(true);
  });
  it('rejects: wrong secret, tampered body, missing, empty, wrong length, non-hex', () => {
    const sig = signPayload(body, 's3cret');
    expect(verifySignature(body, sig, 'other')).toBe(false);
    expect(verifySignature(body.replace('1000', '1'), sig, 's3cret')).toBe(
      false,
    );
    expect(verifySignature(body, undefined, 's3cret')).toBe(false);
    expect(verifySignature(body, '', 's3cret')).toBe(false);
    expect(verifySignature(body, sig.slice(2), 's3cret')).toBe(false);
    expect(verifySignature(body, 'z'.repeat(64), 's3cret')).toBe(false);
  });
});
