const { HealthController } = require('../dist/database/health.controller');

test('readiness checks the writable replica-set primary with a bounded driver command', async () => {
  const command = jest.fn().mockResolvedValue({ isWritablePrimary: true, setName: 'rs0' });
  const findOne = jest.fn().mockResolvedValue(null);
  const health = new HealthController({ readyState: 1, db: { command, collection: () => ({ findOne }) } });
  const deadline = jest.spyOn(AbortSignal, 'timeout');
  try {
    await expect(health.ready()).resolves.toEqual({ message: 'PointPal database ready' });
    expect(deadline).toHaveBeenCalledWith(2000);
    expect(command).toHaveBeenCalledWith({ hello: 1 }, { signal: deadline.mock.results[0].value });
    expect(findOne).toHaveBeenCalledWith({ _id: '006-business-settings-expand' }, { signal: deadline.mock.results[1].value });
    findOne.mockResolvedValue({ state: 'applying' });
    await expect(health.ready()).rejects.toMatchObject({ status: 503 });
  } finally { deadline.mockRestore(); }
});

test('readiness maps driver cancellation to service unavailable', async () => {
  const command = jest.fn().mockRejectedValue(new DOMException('Probe timed out', 'TimeoutError'));
  const health = new HealthController({ readyState: 1, db: { command } });
  await expect(health.ready()).rejects.toMatchObject({ status: 503 });
});
