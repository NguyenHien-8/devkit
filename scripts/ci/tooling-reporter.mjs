import { relative } from "node:path";
import { Readable } from "node:stream";
import { spec } from "node:test/reporters";

// Observe completed files in the existing console stream. A third independent
// reporter exceeds the listener budget of Node's shared TestsStream.
export default async function* report(events) {
	const summaries = [];
	async function* observe() {
		for await (const event of events) {
			const { type, data } = event;
			if (type === "test:summary" && data.file)
				summaries.push(
					JSON.stringify({
						file: relative(process.cwd(), data.file).replaceAll("\\", "/"),
						success: data.success,
						counts: data.counts,
					}),
				);
			yield event;
		}
	}
	for await (const chunk of Readable.from(observe()).pipe(new spec())) process.stdout.write(chunk);
	yield summaries.join("\n") + "\n";
}
