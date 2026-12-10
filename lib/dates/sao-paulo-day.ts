/** Start or inclusive end of a user-selected Sao Paulo calendar day (UTC-03:00). */
export function saoPauloDayISO(day: string, end = false): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Error("Data inválida. Informe dia, mês e ano.");
  const suffix = end ? "T23:59:59.999-03:00" : "T00:00:00.000-03:00";
  const value = new Date(day + suffix);
  if (!Number.isFinite(value.getTime()) ||
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo",
      year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value)
      .reduce((parts, part) => {
        if (part.type === "year") parts.year = part.value;
        if (part.type === "month") parts.month = part.value;
        if (part.type === "day") parts.day = part.value;
        return parts;
      }, {} as { year?: string; month?: string; day?: string }).year === undefined
  ) throw Error("Data inválida.");
  // Validate calendar inputs, including leap years.
  if (new Date(day + "T12:00:00.000Z").toISOString().slice(0, 10) !== day) {
    throw Error("Dia inexistente no calendário.");
  }
  return value.toISOString();
}
