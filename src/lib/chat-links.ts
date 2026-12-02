import { find } from "linkifyjs";

export function chatLinks(text: string) {
  return find(text, "url").filter((link) => /^https?:\/\//i.test(link.href));
}