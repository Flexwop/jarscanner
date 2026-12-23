let kept: File | null = null;

export function keepForComparison(file: File | null): void {
  kept = file;
}

export const keptFile = () => kept;
