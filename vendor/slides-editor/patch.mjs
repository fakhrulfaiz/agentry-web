/**
 * Univer Slides 1.3.1 (Apache-2.0) ships without a working text editor: its editor container draws an empty box and
 * never registers an editor, and ending an edit saves the old text. These are the changes that make text editable.
 */
export function patchSlidesUi(source) {
  let out = source
  const sub = (from, to) => {
    if (out.split(from).length !== 2) throw new Error(`slides-ui patch no longer applies:\n${from}`)
    out = out.replace(from, () => to)
  }
  sub(`	useEffect(() => {
		if (!disableAutoFocus) slideEditorManagerService.setFocus(true);`, `	const hostRef = useRef(null);
	useEffect(() => {
		if (!hostRef.current) return;
		const made = editorService.register({
			editorUnitId: SLIDE_EDITOR_ID,
			initialSnapshot: { id: SLIDE_EDITOR_ID, body: { dataStream: "\\r\\n", textRuns: [], customRanges: [], customBlocks: [], paragraphs: [{ startIndex: 0 }], sectionBreaks: [{ startIndex: 1 }] }, documentStyle: {} }
		}, hostRef.current);
		return () => made.dispose();
	}, [editorService]);
	useEffect(() => {
		if (!disableAutoFocus) slideEditorManagerService.setFocus(true);`)
  sub(`			height: state.height
		}
	});
}

//#endregion
//#region src/views/slide-bar/SlideBar.tsx`, `			height: state.height
		},
		children: jsx("div", { ref: hostRef, style: { position: "relative", width: "100%", height: "100%", background: "white" } })
	});
}

//#endregion
//#region src/views/slide-bar/SlideBar.tsx`)
  sub(`		curRichText.refreshDocumentByDocData();
		curRichText.resizeToContentSize();
		const richText = {
			bl: 1,
			fs: curRichText.fs,
			text: curRichText.text
		};`, `		const typed = this._instanceSrv.getUnit(SLIDE_EDITOR_ID)?.getBody();
		if (typed && curRichText.documentData) curRichText.documentData.body = JSON.parse(JSON.stringify(typed));
		if (curRichText.__agentryBase) Object.assign(curRichText.documentData, JSON.parse(curRichText.__agentryBase));
		curRichText.refreshDocumentByDocData();
		const richText = { rich: JSON.parse(JSON.stringify(curRichText.documentData)) };`)
  sub(`		this._curRichText = targetObject;`, `		this._curRichText = targetObject;
		targetObject.__agentryBase ??= JSON.stringify({ id: targetObject.documentData.id, documentStyle: targetObject.documentData.documentStyle });`)
  // Re-showing the editor on every change put the cursor back where it started: typed text came out reversed.
  sub(`		editingRichText.refreshDocumentByDocData();
		editingRichText.resizeToContentSize();
		const { unitId } = this._renderContext;
		this._handleEditorVisible({
			visible: true,
			eventType: 3,
			unitId
		});`, ``)
  sub(`		activePage.pageElements[oKey] = merge(activePage.pageElements[oKey], props);`, `		activePage.pageElements[oKey] = props.richText ? { ...activePage.pageElements[oKey], ...props } : merge(activePage.pageElements[oKey], props);`)
  return out
}
