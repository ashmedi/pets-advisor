/** Runs once when the server starts: a missing AI key must be reported at once. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { chatModel } = await import('./lib/ai/model');
    chatModel(process.env);
  }
}
