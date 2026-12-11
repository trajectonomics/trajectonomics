/** The sign-in, first-sign-in, device and consent words, plus the scope descriptions. */
export interface PageWords {
	readonly signInTitle: string
	readonly signInDescription: string
	readonly signInGoogle: string
	readonly signInGithub: string
	readonly signInLine: string
	readonly signInSoon: string
	readonly signInMore: string
	readonly signInPasskey: string
	readonly signInPrivacy: string
	readonly signInTerms: string
	readonly signInError: string
	readonly signInPasskeyError: string
	readonly signInLineNoEmail: string
	readonly signInNoScript: string
	readonly signInDeleted: string
	readonly signInCancelled: string

	readonly welcomeTitle: string
	readonly welcomeDescription: string
	readonly welcomeContinue: string
	readonly welcomeError: string
	readonly welcomePrivacy: string

	readonly deviceTitle: string
	readonly deviceDescription: string
	readonly deviceCodeLabel: string
	readonly deviceSignedInAs: string
	readonly deviceConfirmWarning: string
	readonly deviceContinue: string
	readonly deviceWants: string
	readonly deviceApprove: string
	readonly deviceDeny: string
	readonly deviceApproved: string
	readonly deviceDenied: string
	readonly deviceInvalid: string
	readonly deviceExpired: string
	readonly deviceError: string
	readonly deviceLoading: string
	readonly deviceUnknownApp: string

	readonly consentTitle: string
	readonly consentHeading: (app: string) => string
	readonly consentDescription: string
	readonly consentWants: string
	readonly consentAllow: string
	readonly consentDeny: string
	readonly consentInvalid: string
	readonly consentError: string
	readonly consentUnknownApp: string

	/** The app's name when the page cannot read it, as in "Back to the app". */
	readonly handbackTheApp: string
	readonly handbackTitle: (app: string) => string
	readonly handbackText: string
	readonly handbackOpen: (app: string) => string

	readonly unsubscribeTitle: string
	readonly unsubscribeDescription: string
	readonly unsubscribeConfirm: string
	readonly unsubscribeButton: string
	readonly unsubscribeDone: string
	readonly unsubscribeAlready: string
	readonly unsubscribeInvalid: string
	readonly unsubscribeError: string
	readonly unsubscribeWorking: string
	readonly unsubscribeAccount: string

	/** A person with JavaScript off, so a page that needs it says what to do next. */
	readonly noScript: string
	/** A signed flow handed to this page has expired, so the page cannot continue it. */
	readonly flowExpired: string
	/** A page's data did not load, and the page offers one retry. */
	readonly loadError: string
	readonly loadRetry: string

	readonly scopeOpenId: string
	readonly scopeProfile: string
	readonly scopeEmail: string
	readonly scopeIdentity: string
	readonly scopeOffline: string
	readonly scopeDataIngest: string
}
