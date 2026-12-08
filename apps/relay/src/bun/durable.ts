import { closeSync, fsyncSync, openSync, renameSync, writeSync } from "node:fs"

/** Writes a file whole or not at all: the text goes to `<path>.tmp`, is fsynced, then is renamed over `path`. */
export function writeDurably(path: string, text: string): void {
	const temporary = `${path}.tmp`
	const fd = openSync(temporary, "w")
	try {
		writeSync(fd, text)
		fsyncSync(fd)
	} finally {
		closeSync(fd)
	}
	renameSync(temporary, path)
}
