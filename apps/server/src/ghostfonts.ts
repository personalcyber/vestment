/** The fonts Ghost offers under Design → Typography (@tryghost/custom-fonts). Ghost ignores any other value, so only these names can be saved to the site's heading_font / body_font settings. */
const HEADING = ["Cardo", "Chakra Petch", "Fira Mono", "Fira Sans", "IBM Plex Serif", "Inter", "JetBrains Mono", "Libre Baskerville", "Lora", "Manrope", "Merriweather", "Noto Sans", "Noto Serif", "Nunito", "Old Standard TT", "Poppins", "Roboto", "Rufina", "Space Grotesk", "Space Mono", "Tenor Sans"];
const BODY = ["Fira Mono", "Fira Sans", "IBM Plex Serif", "Inter", "JetBrains Mono", "Lora", "Manrope", "Merriweather", "Noto Sans", "Noto Serif", "Nunito", "Poppins", "Roboto", "Space Mono"];

/** The Ghost font that matches the first family of a CSS font stack, or "" (use the theme's own font) when Ghost has no such font. */
export function ghostFont(stack: string, kind: "heading" | "body"): string {
  const first = (stack.split(",")[0] ?? "").replace(/^[\s"']+|[\s"']+$/g, "").toLowerCase();
  return (kind === "heading" ? HEADING : BODY).find((n) => n.toLowerCase() === first) ?? "";
}
