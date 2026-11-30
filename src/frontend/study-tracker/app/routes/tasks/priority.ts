export function togglePriority(current: string | null, selected: string): string | null {
  return current === selected ? null : selected;
}

export function priorityCategory(priority: string | null): "high" | "med" | "low" | "none" {
  switch (priority?.toLowerCase()) {
    case "high": return "high";
    case "medium": return "med";
    case "low": return "low";
    default: return "none";
  }
}
