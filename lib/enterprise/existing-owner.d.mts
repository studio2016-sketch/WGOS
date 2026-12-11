export function readExistingOwner(session: unknown, sql: (parts: TemplateStringsArray, ...params: any[]) => PromiseLike<unknown>): Promise<{actorId:string}|null>;
