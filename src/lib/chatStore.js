import { supabase } from './supabase'
import { newestOf } from './bigReads.js'
import { cardsForSaving } from './webCards.js'

// Saved chats (52-chat.sql): ai_chat_folders, ai_chats, ai_chat_messages.
// Every row belongs to the signed-in person and row-level security lets
// only them read, write or delete it. Nothing here is called for a visitor:
// a signed-out chat lives in the browser tab only (src/lib/chat.js).
//
// Every function returns Supabase's { data, error } unchanged.

// The tables are missing until 52-chat.sql has been applied. Chat still
// works then; it just is not saved.
export function tablesMissing(error) {
  return error?.code === 'PGRST205' || error?.code === '42P01'
}

export function listFolders() {
  return supabase.from('ai_chat_folders').select('id, name, created_at').order('created_at', { ascending: true })
}
export function createFolder(name) {
  return supabase.from('ai_chat_folders').insert({ name: String(name).trim().slice(0, 60) }).select('id, name, created_at').single()
}
export function renameFolder(id, name) {
  return supabase.from('ai_chat_folders').update({ name: String(name).trim().slice(0, 60) }).eq('id', id)
}
// The database keeps the folder's chats and moves them to no folder.
export function deleteFolder(id) {
  return supabase.from('ai_chat_folders').delete().eq('id', id)
}

export function listChats() {
  return supabase.from('ai_chats').select('id, title, folder_id, created_at, updated_at').order('updated_at', { ascending: false }).limit(500)
}
export function createChat(title) {
  return supabase.from('ai_chats').insert({ title: String(title).trim().slice(0, 80) || 'New chat' }).select('id, title, folder_id, created_at, updated_at').single()
}
export function renameChat(id, title) {
  return supabase.from('ai_chats').update({ title: String(title).trim().slice(0, 80) }).eq('id', id)
}
export function moveChat(id, folderId) {
  return supabase.from('ai_chats').update({ folder_id: folderId || null }).eq('id', id)
}
// Its messages go with it (cascade).
export function deleteChat(id) {
  return supabase.from('ai_chats').delete().eq('id', id)
}
export function deleteAllChats(userId) {
  return supabase.from('ai_chats').delete().eq('user_id', userId)
}

// The newest 400 of a saved chat, oldest first. (Asked oldest first with a
// limit, a long chat would reopen without its latest answers.)
// -> { data, error, earlier }
export function listMessages(chatId) {
  return newestOf(supabase, 'ai_chat_messages', {
    columns: 'id, role, content, context, cards, sources, created_at',
    match: { chat_id: chatId },
    limit: 400,
  })
}
export function addMessage(chatId, m) {
  return supabase.from('ai_chat_messages').insert({
    chat_id: chatId, role: m.role, content: String(m.content || '').slice(0, 8000), context: String(m.context || '').slice(0, 3000),
    cards: cardsForSaving(m.cards), sources: Array.isArray(m.sources) ? m.sources : [],
  }).select('id').single()
}
export function addMessages(chatId, list) {
  return supabase.from('ai_chat_messages').insert(list.map((m, i) => ({
    chat_id: chatId, role: m.role, content: String(m.content || '').slice(0, 8000), context: String(m.context || '').slice(0, 3000),
    cards: cardsForSaving(m.cards), sources: Array.isArray(m.sources) ? m.sources : [],
    // One timestamp per message, in order, so the chat reads back in order.
    created_at: new Date(Date.now() - (list.length - i) * 1000).toISOString(),
  })))
}
export function deleteMessage(id) {
  return supabase.from('ai_chat_messages').delete().eq('id', id)
}
