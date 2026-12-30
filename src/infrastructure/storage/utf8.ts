/** Preserve the BOM as part of the text so encoding a valid record reproduces its original bytes. */
export function decodeUtf8(bytes: Uint8Array): string {
	return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
}
