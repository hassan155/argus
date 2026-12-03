export const onboardingSample = '{"severity":"INFO","source":"my-app","message":"Application is ready"}'

export function onboardingStatus(connected: boolean) {
  return connected ? 'READY FOR YOUR EVENTS' : 'CONNECTING TO LOCAL SERVER'
}
