export class ConflictError extends Error {
  constructor(
    public tab: string,
    public id: string,
    public fields: string[],
  ) {
    super(`"${fields.join(", ")}" changed elsewhere since you loaded it`);
  }
}
export class NotFoundError extends Error {
  constructor(
    public tab: string,
    public id: string,
  ) {
    super(`${tab} ${id} not found (it may have been deleted on another device)`);
  }
}
