import { Test } from '@nestjs/testing';
import { QrModule } from './qr.module';

describe('QrModule', () => {
  it('should compile the module', async () => {
    const module = await Test.createTestingModule({
      imports: [QrModule],
    }).compile();

    expect(module).toBeDefined();
  });
});
