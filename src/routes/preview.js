// The options for review at /preview/... (src/lib/previewOptions.js). One
// group, loaded only when one of those addresses is opened, so the first
// download does not grow. Each page is wrapped so search engines are asked
// to leave it out, the same way "Page not found" does it: a robots tag that
// is there while the page is open and goes when the person moves on.
import { createElement, useEffect } from 'react'
import PreviewIndexPage from '../pages/preview/PreviewIndex'
import HomeOptionAPage from '../pages/preview/HomeOptionA'
import HomeOptionBPage from '../pages/preview/HomeOptionB'
import HeaderOptionPagePage from '../pages/preview/HeaderOptionPage'
import PostOptionAPage from '../pages/preview/PostOptionA'
import PostOptionBPage from '../pages/preview/PostOptionB'

function useNoindex() {
  useEffect(() => {
    const tag = document.createElement('meta')
    tag.setAttribute('name', 'robots')
    tag.setAttribute('content', 'noindex')
    tag.setAttribute('data-preview', '1')
    document.head.appendChild(tag)
    return () => tag.remove()
  }, [])
}

const notIndexed = (Page, name) => {
  function Preview(props) {
    useNoindex()
    return createElement(Page, props)
  }
  Preview.displayName = name
  return Preview
}

export const PreviewIndex = notIndexed(PreviewIndexPage, 'PreviewIndex')
export const HomeOptionA = notIndexed(HomeOptionAPage, 'HomeOptionA')
export const HomeOptionB = notIndexed(HomeOptionBPage, 'HomeOptionB')
export const HeaderOptionPage = notIndexed(HeaderOptionPagePage, 'HeaderOptionPage')
export const PostOptionA = notIndexed(PostOptionAPage, 'PostOptionA')
export const PostOptionB = notIndexed(PostOptionBPage, 'PostOptionB')
