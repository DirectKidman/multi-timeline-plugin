import {
	App,
	Notice,
	Plugin,
	FuzzySuggestModal,
	TFolder,
	TFile,
	normalizePath,
} from "obsidian";

// SceneData
//     characters: who appear in the scene.
//     start:      time to start
//     end:        time to end
//     title:      scene title
//     color:      color to draw scene rect
//     link:       link to obsidian note
//
// Characters,start and end should be written in the property of the scene note.
interface SceneData {
	characters: string[];
	start: string;
	end: string;
	title: string;
	color: string;
	link?: string;
}

// Modal for select scenario
export class ScenarioSelectModal extends FuzzySuggestModal<string> {
	scenarios: string[];
	onSelect: (path: string) => void;

	constructor(
		app: App,
		scenarios: string[],
		onSelect: (path: string) => void,
	) {
		super(app);
		this.scenarios = scenarios;
		this.onSelect = onSelect;
	}

	getItems(): string[] {
		return this.scenarios;
	}

	getItemText(item: string): string {
		return item.split("/")[1];
	}

	onChooseItem(item: string, evt: MouseEvent | KeyboardEvent): void {
		this.onSelect(item);
		this.close();
	}
}

export default class SceneTimelinePlugin extends Plugin {
	async onload() {
		this.addCommand({
			id: "insert-scene-timeline-svg",
			name: "Insert Scene Timeline (SVG)",
			callback: async () => {
				const scenariosFolder =
					this.app.vault.getFolderByPath("Scenarios");
				if (!(scenariosFolder instanceof TFolder)) {
					new Notice("No Scenarios folder found");
					return;
				}

				const scenarioFolders = scenariosFolder.children
					.filter((f) => f instanceof TFolder)
					.map((f) => f.path);

				if (scenarioFolders.length === 0) {
					new Notice("No scenario in the Scenario folder");
					return;
				}

				new ScenarioSelectModal(
					this.app,
					scenarioFolders,
					async (selectedPath) => {
						await this.generateSceneTimelineSVG(selectedPath);
						new Notice("Scene timeline (SVG) inserted!");
					},
				).open();
			},
		});

		new Notice("Scene Timeline Plugin loaded");
	}

	// collect scene data from "Scenario/SelectedScenario/Scenes"
	async collectSceneData(scenarioPath: string): Promise<SceneData[]> {
		const scenePath = normalizePath(`${scenarioPath}/Scenes`);
		const sceneFolder = this.app.vault.getFolderByPath(scenePath);

		if (!(sceneFolder instanceof TFolder)) {
			new Notice("No Scenes folder found");
			return [];
		}

		const scene_data: SceneData[] = [];
		for (const scene of sceneFolder.children) {
			if (scene instanceof TFile) {
				const cache = this.app.metadataCache.getFileCache(scene);
				const fm = cache?.frontmatter;
				if (!fm?.start || !fm?.end || !fm?.characters || !fm?.color)
					continue;

				scene_data.push({
					characters: fm.characters,
					start: fm.start,
					end: fm.end,
					title: scene.name.replace(/\.[^/.]+$/, ""), // remove ext
					color: fm.color,
					link: scene.path,
				});
			}
		}
		return scene_data;
	}

	// generate_svg
	async generateSceneTimelineSVG(scenarioPath: string) {
		const scenes = await this.collectSceneData(scenarioPath);
		if (scenes.length === 0) {
			new Notice("No scene data found.");
			return;
		}
		// all characters without duplication.
		const characters = [
			...new Set(scenes.flatMap((s) => s.characters)),
		].sort();
		
		// These variables never get undefined.
		const minTime = scenes
			.map((s) => s.start)
			.sort()
			.first()!;
		const maxTime = scenes
			.map((s) => s.end)
			.sort()
			.last()!;

		// console.log(minTime, maxTime);

		// Generate time range of timeline.
		const times = this.generateTimeSlots(minTime, maxTime, 30);

		const widthPerChar = 120;
		const heightPerHalfHour = 40;
		const leftMargin = 80;
		const topMargin = 40;

		const svgWidth = leftMargin + characters.length * widthPerChar + 20;
		const svgHeight = topMargin + times.length * heightPerHalfHour + 40;

		let svg = `<svg width="${svgWidth}" height="${svgHeight}" xmlns="http://www.w3.org/2000/svg" style="background-color:#ffffff;font-family: sans-serif;">`;

		// generate arrow
		svg += `<line x1="${leftMargin - 30}" y1="${topMargin - 10}" x2="${leftMargin - 30}" y2="${svgHeight - 30}" stroke="black" marker-end="url(#arrow)"/>`;
		svg += `<defs><marker id="arrow" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 Z" fill="black"/></marker></defs>`;

		// generate grid
		times.forEach((t, i) => {
			const y = topMargin + i * heightPerHalfHour;
			svg += `<text x="${leftMargin - 40}" y="${y + 5}" font-size="12" text-anchor="end">${t}</text>`;
			svg += `<line x1="${leftMargin}" y1="${y}" x2="${svgWidth - 10}" y2="${y}" stroke="#ddd"/>`;
		});

		// header
		characters.forEach((c, i) => {
			const x = leftMargin + i * widthPerChar + widthPerChar / 2;
			svg += `<text x="${x}" y="20" text-anchor="middle" font-weight="bold">${c}</text>`;
		});

		// Draw scenes
		for (const s of scenes) {
			for (const ch of s.characters) {
				const charIndex = characters.indexOf(ch);
				const startY =
					topMargin +
					this.timeToY(s.start, minTime, heightPerHalfHour);
				const endY =
					topMargin + this.timeToY(s.end, minTime, heightPerHalfHour);
				const x = leftMargin + charIndex * widthPerChar + 10;
				const width = widthPerChar - 20;
				const height = Math.max(20, endY - startY || 20);

				svg += `<rect x="${x}" y="${startY}" width="${width}" height="${height}" rx="8" ry="8" fill="${s.color}" stroke="#333"/>`;

				// link doesn't work...
				const textY = startY + height / 2 + 4;
				if (s.link) {
					svg += `<a href="app://obsidian.md/${encodeURIComponent(s.link)}"><text x="${x + width / 2}" y="${textY}" text-anchor="middle" font-size="12" fill="black">${s.title}</text></a>`;
				} else {
					svg += `<text x="${x + width / 2}" y="${textY}" text-anchor="middle" font-size="12" fill="black">${s.title}</text>`;
				}
			}
		}

		svg += `</svg>`;

		// save
		const svgPath = normalizePath(`${scenarioPath}/timeline.svg`);
		let file = this.app.vault.getAbstractFileByPath(svgPath);
		if (file instanceof TFile) {
			await this.app.vault.modify(file, svg);
		} else {
			file = await this.app.vault.create(svgPath, svg);
		}
	}

	// calculate value Y for grid etc.
	timeToY(time: string, base: string, scale: number): number {
		const [h, m] = time.split(":").map(Number);
		const [bh, bm] = base.split(":").map(Number);
		const minutes = (h - bh) * 60 + (m - bm);
		return (minutes / 30) * scale;
	}

	// generate time.
	generateTimeSlots(
		start: string,
		end: string,
		stepMinutes: number,
	): string[] {
		const times: string[] = [];
		let [h, m] = start.split(":").map(Number);
		const [eh, em] = end.split(":").map(Number);
		while (h < eh || (h === eh && m <= em)) {
			times.push(
				`${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`,
			);
			m += stepMinutes;
			if (m >= 60) {
				m -= 60;
				h++;
			}
		}
		return times;
	}
}
