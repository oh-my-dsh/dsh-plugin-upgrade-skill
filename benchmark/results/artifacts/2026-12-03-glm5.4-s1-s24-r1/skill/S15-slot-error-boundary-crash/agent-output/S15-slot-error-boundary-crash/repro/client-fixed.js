export function AttachmentChips(props, className) {
  const occurrences = (props.input?.occurrences ?? []).filter(item => item.source === SOURCE);
  if (occurrences.length === 0) return null;
  return h('div', { className }, ...occurrences.map(occurrence => {
    const record = records.get(occurrence.ref);
    const status = record?.status ?? 'missing';
    const imageItem = status !== 'missing'
      ? (record?.items ?? []).find(item => isImagePath(item.path))
      : undefined;
    return h('div', {
      className: 'chip',
      'data-status': status,
      'data-image': imageItem === undefined ? undefined : '1',
      key: occurrence.occurrenceId,
      onClick: imageItem === undefined ? undefined : event => {
        if (event.target.closest?.('.remove') !== null) return;
        openImageViewer({ src: objectUrlOf(imageItem.file), name: imageItem.path });
      },
    },
      h('span', { className: 'name' }, record?.label ?? occurrence.label),
      imageItem !== undefined && h('div', { className: 'hover-card' },
        h('img', { src: objectUrlOf(imageItem.file), alt: imageItem.path })),
      h('button', {
        type: 'button',
        className: 'remove',
        disabled: (props.input?.phase ?? 'plain') !== 'plain',
        onClick: () => props.remove(occurrence),
      }, 'x'));
  }));
}

export function AttachmentDock(props) {
  useRevision();
  return AttachmentChips(props, 'dock');
}
