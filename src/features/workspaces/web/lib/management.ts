import { sessionFetch } from "../../../../shared/web/lib/browser-session";
import type { managementOptions, SetupInput } from "../../services/setup";

export type Management = Awaited<ReturnType<typeof managementOptions>> & { last?: { root: string; folder?: string } };
export type Project = Management["members"][number];
export type Operation = {
	kind: "create" | "checkout" | "initialize" | "open" | NonNullable<SetupInput["action"]>;
	project?: Project;
	folder?: string;
};

export async function managementRequest<T>(input?: SetupInput, signal?: AbortSignal, discover = false): Promise<T> {
	const response = await sessionFetch("/api/management" + (discover ? "/discover" : ""), {
		method: input ? "POST" : "GET",
		signal,
		headers: { "X-DevKit-Setup": "1", "Content-Type": "application/json" },
		body: input ? JSON.stringify(input) : undefined,
	});
	const data = await response.json();
	if (!response.ok) throw new Error(data.error);
	return data;
}

const en = {
	project: "New project",
	organization: "New organization",
	move: "Move",
	rename: "Rename",
	parent: "Destination",
	members: "Members",
	scopeName: "Name",
	kinds: { organization: "Organization", project: "Project", repository: "Repository", workspace: "Workspace" },
	create: "New workspace",
	checkout: "Open local project",
	initialize: "Initialize here",
	open: "Open workspace",
	register: "Add project",
	import: "Import project",
	relocate: "Relocate",
	detach: "Detach",
	restore: "Restore",
	view: "Open",
	external: "External",
	local: "Repository-local",
	storage: "Storage",
	sources: "Sources",
	workspace: "Workspace",
	select: "Select workspace",
	none: "No workspace selected",
	blank: "No projects yet",
	unconfigured: "This folder is not configured",
	invalid: "Configuration needs attention",
	repair: "Correct the configuration and retry, or open another workspace.",
	localOnly: "Use a loopback address to manage projects.",
	grant:
		"For other folders, launch devkit browser --setup <sources> --storage-parent <storage> outside the repository.",
	search: "Find by name, key or path",
	all: "All projects",
	online: "Available",
	offline: "Source unavailable",
	detached: "Detached",
	unavailable: "Unavailable",
	noMatch: "No matching projects",
	loading: "Loading projects…",
	scanning: "Finding repositories…",
	working: "Working…",
	folder: "Workspace folder",
	name: "Workspace name",
	repository: "Git checkout",
	choose: "Choose a repository",
	noRepos: "No checkouts found. Check the source folder and try again.",
	refresh: "Discover again",
	importNote: "Copy and verify local records, settings, attachments and architecture. The original stays in place.",
	detachNote: "Remove this project from the workspace. Its data is retained for restoration.",
	restoreNote: "Reattach the retained data with its original key.",
	relocateNote: "Change the source checkout for this project. Its key and records stay in place.",
	newMap: "Initialize architecture in external storage",
	createNote: "Create an empty workspace in",
	openNote: "Switch the browser server to this workspace. Other tabs will need to reload.",
	localNote: "Write the configuration and project files in this folder.",
	failed: "Unable to load projects.",
};
const vi: typeof en = {
	project: "Tạo dự án",
	organization: "Tạo tổ chức",
	move: "Di chuyển",
	rename: "Đổi tên",
	parent: "Nơi đến",
	members: "Thành viên",
	scopeName: "Tên",
	kinds: { organization: "Tổ chức", project: "Dự án", repository: "Kho mã", workspace: "Không gian làm việc" },
	create: "Tạo không gian làm việc",
	checkout: "Mở dự án cục bộ",
	initialize: "Khởi tạo tại đây",
	open: "Mở không gian làm việc",
	register: "Thêm dự án",
	import: "Nhập dự án",
	relocate: "Đổi đường dẫn",
	detach: "Tách",
	restore: "Khôi phục",
	view: "Mở",
	external: "Lưu trữ ngoài",
	local: "Trong kho mã",
	storage: "Lưu trữ",
	sources: "Mã nguồn",
	workspace: "Không gian làm việc",
	select: "Chọn không gian làm việc",
	none: "Chưa chọn không gian làm việc",
	blank: "Chưa có dự án",
	unconfigured: "Thư mục chưa được cấu hình",
	invalid: "Cần kiểm tra cấu hình",
	repair: "Sửa cấu hình và thử lại hoặc mở không gian làm việc khác.",
	localOnly: "Dùng địa chỉ loopback để quản lý dự án.",
	grant:
		"Để chọn thư mục khác, chạy devkit browser --setup <nguồn> --storage-parent <lưu-trữ> với nơi lưu trữ bên ngoài kho mã.",
	search: "Tìm theo tên, mã hoặc đường dẫn",
	all: "Tất cả dự án",
	online: "Sẵn sàng",
	offline: "Mất kết nối mã nguồn",
	detached: "Đã tách",
	unavailable: "Không khả dụng",
	noMatch: "Không tìm thấy dự án",
	loading: "Đang tải dự án…",
	scanning: "Đang tìm kho mã…",
	working: "Đang xử lý…",
	folder: "Thư mục lưu trữ",
	name: "Tên không gian làm việc",
	repository: "Kho Git",
	choose: "Chọn kho mã",
	noRepos: "Không tìm thấy kho mã. Kiểm tra thư mục nguồn rồi thử lại.",
	refresh: "Quét lại",
	importNote: "Sao chép và xác minh dữ liệu, cấu hình, tệp đính kèm và kiến trúc. Giữ nguyên bản gốc.",
	detachNote: "Tách dự án khỏi không gian làm việc. Dữ liệu vẫn được giữ để khôi phục.",
	restoreNote: "Kết nối lại dữ liệu đã lưu với mã ban đầu.",
	relocateNote: "Thay đổi kho mã nguồn của dự án. Giữ nguyên mã và dữ liệu.",
	newMap: "Khởi tạo kiến trúc trong bộ nhớ ngoài",
	createNote: "Tạo không gian làm việc trống tại",
	openNote: "Chuyển máy chủ sang không gian làm việc này. Các tab khác sẽ cần tải lại.",
	localNote: "Ghi cấu hình và tệp dự án vào thư mục này.",
	failed: "Không thể tải dự án.",
};
export function projectLabels(locale: string) {
	return locale === "vi" ? vi : en;
}
