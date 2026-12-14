export function isEligibleProperty(property: string, approved: string, entries: ReadonlyArray<{siteUrl:string; permissionLevel?:string}>): boolean {
 return Boolean(property && property === approved && entries.some(entry => entry.siteUrl === property && ["siteOwner","siteFullUser","siteRestrictedUser"].includes(entry.permissionLevel || "")));
}
