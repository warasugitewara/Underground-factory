/** frames[i] は h 行、各行 w 文字。'.' は透明。 */
export interface SpriteDef {
  name: string;
  w: number;
  h: number;
  palette: Record<string, string | null>;
  frames: string[][];
  fps: number;
}
