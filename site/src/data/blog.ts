// Blog posts live in src/content/blog as Markdown (made by tools/build-blog.py from content/articles).
// A post dated in the future is left out until the site is rebuilt on or after that day.
type Post = { frontmatter: { title: string; description: string; date: string; topic: string; cover: string; words: number }; Content: any; file: string };
const all = Object.values(import.meta.glob<Post>("../content/blog/*.md", { eager: true }));
const today = new Date().toISOString().slice(0, 10);
export const posts = all
  .map((p) => ({ ...p.frontmatter, Content: p.Content, slug: p.file.split("/").pop()!.replace(/\.md$/, ""), minutes: Math.max(2, Math.round(p.frontmatter.words / 220)) }))
  .filter((p) => p.date <= today || import.meta.env.DEV)
  .sort((a, b) => (a.date < b.date ? 1 : -1));
export const nice = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" });
