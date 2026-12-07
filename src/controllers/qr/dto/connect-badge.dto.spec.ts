import { ValidationPipe } from '@nestjs/common';
import { ConnectBadgeDto } from './connect-badge.dto';

describe('ConnectBadgeDto', () => {
  // Same options the QrController applies.
  const pipe = new ValidationPipe({ whitelist: true, transform: true });
  const validate = (value: unknown) =>
    pipe.transform(value, { type: 'body', metatype: ConnectBadgeDto });

  it('trims surrounding whitespace from every field', async () => {
    const result = await validate({
      qrCode: '  ABC123 ',
      name: ' Ada Lovelace  ',
      badgeNumber: ' 42 ',
    });

    expect(result).toEqual({
      qrCode: 'ABC123',
      name: 'Ada Lovelace',
      badgeNumber: '42',
    });
  });

  it('rejects whitespace-only fields as empty', async () => {
    await expect(
      validate({ qrCode: 'ABC123', name: '   ', badgeNumber: '42' }),
    ).rejects.toThrow();
  });

  it('still rejects non-string values', async () => {
    await expect(
      validate({ qrCode: 'ABC123', name: 'Ada', badgeNumber: 42 }),
    ).rejects.toThrow();
  });
});
