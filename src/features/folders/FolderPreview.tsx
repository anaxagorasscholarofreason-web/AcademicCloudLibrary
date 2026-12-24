import folderPreview from '../../assets/folder-preview.png'

export function FolderPreview({ name, detail }: { name: string; detail?: string }) {
  const characters = Array.from(name)
  const preview = characters.length > 10 ? characters.slice(0, 9).join('') + '....' : name
  return <>
    <span className="folder-art" aria-hidden="true"><img src={folderPreview} alt=""/><b>{preview}</b></span>
    {detail && <span className="folder-preview-detail">{detail}</span>}
  </>
}
