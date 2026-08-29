/**
 * Drag-and-drop payload types.
 *
 * Namespaced MIME types rather than `text/plain`, so a stray text drop from
 * another application cannot be mistaken for an item or folder move.
 */

export const ITEM_DRAG_TYPE = 'application/x-vault-items'
export const FOLDER_DRAG_TYPE = 'application/x-vault-folder'
