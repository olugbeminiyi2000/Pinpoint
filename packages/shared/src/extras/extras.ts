// Links and images on a comment (D-156, D-169): the parts the inbox and the widget share. No zod
// here, so the widget can take it without the schemas (D-047).
export { linkText, addressWrong } from "./link-words";
export { shrinkImage, NotAnImage, type Shrunk } from "./shrink-image";
