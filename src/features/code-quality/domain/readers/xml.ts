import { SaxesParser } from "saxes";
import { bounded, ReportError, requireValue } from "./model.ts";

type Attr = Record<string, string>;
export function xml(
	text: string,
	root: string,
	parents: Record<string, string[]>,
	open: (name: string, attrs: Attr, stack: string[]) => void,
	close: (name: string) => void,
	source?: (value: string) => void,
) {
	const parser = new SaxesParser();
	const stack: string[] = [];
	let elements = 0;
	parser.on("doctype", (value) => {
		const known =
			root === "report"
				? /^report\s+PUBLIC\s+"-\/\/JACOCO\/\/DTD Report 1\.1\/\/EN"\s+"report\.dtd"$/
				: /^coverage\s+SYSTEM\s+"(?:https?:\/\/(?:cobertura\.sourceforge\.net\/xml|cobertura\.github\.io\/cobertura\/xml)\/)?coverage-04\.dtd"$/;
		requireValue(known.test(value.trim()), "Unsupported document declaration.", "schema");
	});
	parser.on("xmldecl", (d) =>
		requireValue(!d.encoding || /^utf-?8$/i.test(d.encoding), "Unsupported XML encoding.", "encoding"),
	);
	parser.on("opentag", ({ name, attributes }) => {
		bounded(++elements <= 500000 && stack.length < 32 && Object.values(attributes).every((v) => v.length <= 65536));
		requireValue(
			Object.hasOwn(parents, name) && parents[name]?.includes(stack.at(-1) ?? ""),
			"Invalid XML coverage structure.",
			"schema",
		);
		open(name, attributes, stack);
		stack.push(name);
	});
	parser.on("text", (value) => {
		if (stack.at(-1) === "source" && source) source(value);
		else requireValue(!value.trim(), "Unexpected XML text.", "schema");
	});
	parser.on("cdata", () => {
		throw new ReportError("schema", "Unexpected CDATA.");
	});
	parser.on("closetag", ({ name }) => {
		stack.pop();
		close(name);
	});
	try {
		parser.write(text).close();
	} catch (error) {
		if (error instanceof ReportError) throw error;
		throw new ReportError("parse", "Malformed coverage XML.");
	}
}
