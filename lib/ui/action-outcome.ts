/** Preserve a successful server write even when a subsequent GET fails. */
export async function persistAndReload<T>(
  save: () => Promise<T>,
  reload: () => Promise<unknown>,
): Promise<{ result: T; refreshError: unknown | null }> {
  const result = await save(); // A failed write still propagates as a write failure.
  try {
    await reload();
    return { result, refreshError: null };
  } catch (refreshError) {
    return { result, refreshError };
  }
}

export const savedButStaleMessage =
  "A operação foi salva, mas a lista não pôde ser atualizada. Atualize a página para conferir. Não repita o lançamento.";
