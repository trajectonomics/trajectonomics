/** Stable codes for every way the organisation footer can fail verification. One code per rule. */
export type OrgFooterFailureCode =
	| "ORG_FOOTER_COLUMN_MISSING"
	| "ORG_FOOTER_LINK_MISSING"
	| "ORG_FOOTER_FACTS_PRESENT"
	| "ORG_FOOTER_RELEASE_LINE_PRESENT"
