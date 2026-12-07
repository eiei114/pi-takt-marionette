import { matchesKey } from "@earendil-works/pi-tui";
import { filterByFuzzyQuery } from "./takt-pi-models.ts";

export interface SearchableListEntry {
  text: string;
  active: boolean;
}

export type SearchableListAction = "confirmed" | "cancelled" | "changed" | "ignored";

const DEFAULT_VISIBLE_LIMIT = 14;

/**
 * Type-to-filter list controller shared by bridge dialogs. Filtering is
 * subsequence fuzzy matching over fully qualified item text; Enter confirms
 * only when an entry is highlighted, and Escape cancels.
 */
export class SearchableListController {
  private query = "";
  private highlight = 0;
  private readonly items: readonly string[];
  private readonly visibleLimit: number;

  constructor(items: readonly string[], visibleLimit = DEFAULT_VISIBLE_LIMIT) {
    this.items = items;
    this.visibleLimit = visibleLimit;
  }

  getQuery(): string {
    return this.query;
  }

  getHighlightedValue(): string | undefined {
    return this.visible()[this.highlight]?.text;
  }

  visible(): SearchableListEntry[] {
    const matches = filterByFuzzyQuery(this.items, this.query, (item) => item, this.visibleLimit);
    return matches.map((text, index) => ({ text, active: index === this.highlight }));
  }

  /** Feed one raw terminal input chunk; returns what the input did. */
  handleInput(data: string): SearchableListAction {
    if (matchesKey(data, "escape")) {
      return "cancelled";
    }
    if (matchesKey(data, "enter")) {
      return this.getHighlightedValue() === undefined ? "ignored" : "confirmed";
    }
    if (matchesKey(data, "up")) {
      this.highlight = Math.max(0, this.highlight - 1);
      return "changed";
    }
    if (matchesKey(data, "down")) {
      const count = this.visible().length;
      this.highlight = Math.min(Math.max(0, count - 1), this.highlight + 1);
      return "changed";
    }
    if (matchesKey(data, "backspace")) {
      if (this.query.length === 0) {
        return "ignored";
      }
      this.query = this.query.slice(0, -1);
      this.highlight = 0;
      return "changed";
    }
    if (data.startsWith("\u001b[200~")) {
      // Bracketed paste: keep the payload up to the terminator, or the rest
      // of the chunk when the terminator has not arrived yet.
      const end = data.indexOf("\u001b[201~");
      return this.appendPaste(end === -1 ? data.slice(6) : data.slice(6, end));
    }
    // Single printable characters and any other multi-character chunk are
    // treated as paste-like text; control sequences never enter the query.
    return this.appendPaste(data);
  }

  /** Append paste-like input with ANSI sequences and control characters removed. */
  private appendPaste(data: string): SearchableListAction {
    const printable = data
      .replace(/\u001b\[[0-?]*[\x20-\x2f]*[@-~]/g, "") // CSI sequences (colors, cursor keys, paste markers)
      .replace(/\u001bO[\s\S]/g, "") // SS3 sequences
      .replace(/\u001b[\s\S]?/g, "") // any other escape prefix
      .split("")
      .filter((char) => char >= " " && char !== "\u007f")
      .join("");
    if (printable.length === 0) {
      return "ignored";
    }
    this.query += printable;
    this.highlight = 0;
    return "changed";
  }
}
