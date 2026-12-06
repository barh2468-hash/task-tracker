export function unreadMessageTotal(items, { excludeMuted = false } = {}) {
  return items.reduce(
    (total, item) => total + (excludeMuted && item.muted ? 0 : Number(item.unread_count || 0)),
    0,
  );
}

export function unreadBadgeText(count, locale) {
  return count > 99 ? `${(99).toLocaleString(locale)}+` : count.toLocaleString(locale);
}

// Compare instants rather than strings, including timestamps with different offsets.
export function newestMessageFirst(left, right) {
  const timestamp = (value) => Date.parse(value) || 0;
  return timestamp(right?.last_message_at) - timestamp(left?.last_message_at);
}
