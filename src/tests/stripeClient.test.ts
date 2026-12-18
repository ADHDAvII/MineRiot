import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStripeAppearance,
  mountEmbeddedCheckoutForm,
  StripeConstructor,
} from '../services/stripeClient';

test('buildStripeAppearance adapts cleanly to amoled dark and light themes', () => {
  const amoled = buildStripeAppearance('amoled', 'ocean');
  assert.equal(amoled.theme, 'night');
  assert.equal(amoled.inputs, 'spaced');
  assert.equal(amoled.labels, 'auto');
  assert.equal(amoled.variables.colorBackground, '#070b11');
  assert.equal(amoled.variables.colorPrimary, '#22d3ee');

  const light = buildStripeAppearance('light', 'mint');
  assert.equal(light.theme, 'stripe');
  assert.equal(light.variables.colorBackground, '#ffffff');
  assert.equal(light.variables.colorPrimary, '#10b981');
});

test('mountEmbeddedCheckoutForm invokes Dahlia Embedded Form 2 lifecycle cleanly', async () => {
  const calls: string[] = [];
  let confirmHandler: ((evt: unknown) => void) | undefined;
  let unmounted = false;

  const mockFactory: StripeConstructor = (pk) => {
    calls.push(`Stripe:${pk}`);
    return {
      initCheckoutFormSdk: ({ clientSecret, appearance }) => {
        calls.push(`initCheckoutFormSdk:${clientSecret}:${appearance.theme}`);
        return {
          createForm: ({ layout }) => {
            calls.push(`createForm:${layout}`);
            return {
              mount: (target) => calls.push(`mount:${String(target)}`),
              unmount: () => { unmounted = true; },
              on: (evt, handler) => {
                calls.push(`on:${evt}`);
                if (evt === 'confirm') confirmHandler = handler;
              },
            };
          },
          loadActions: async () => {
            calls.push('loadActions');
            return {
              type: 'success',
              actions: {
                confirm: async ({ formConfirmEvent }) => {
                  calls.push(`actions.confirm:${String(formConfirmEvent)}`);
                  return { type: 'complete' };
                },
              },
            };
          },
        };
      },
    };
  };

  let confirmStatus: { ok: boolean; error?: string } | undefined;
  const handle = await mountEmbeddedCheckoutForm({
    stripeFactory: mockFactory,
    publishableKey: 'pk_test_123',
    clientSecret: 'cs_test_secret_abc',
    mountTarget: '#checkout-form',
    appearance: buildStripeAppearance('amoled', 'ocean'),
    onConfirmResult: (res) => { confirmStatus = res; },
  });

  assert.deepEqual(calls.slice(0, 6), [
    'Stripe:pk_test_123',
    'initCheckoutFormSdk:cs_test_secret_abc:night',
    'createForm:expanded',
    'mount:#checkout-form',
    'loadActions',
    'on:confirm',
  ]);

  assert.ok(confirmHandler);
  await confirmHandler('evt_payload');
  assert.ok(calls.includes('actions.confirm:evt_payload'));
  assert.deepEqual(confirmStatus, { ok: true });

  handle.unmount();
  assert.equal(unmounted, true);
});
