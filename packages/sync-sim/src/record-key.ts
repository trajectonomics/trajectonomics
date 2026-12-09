/** A record in a device's state or the relay's rows, keyed by its type and id. */
export const keyOf = (type: string, id: string): string => `${type}\u0000${id}`
