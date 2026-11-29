<script lang="ts">
import type { WealthWords } from "../../lib/view/net-worth/wealth-words"

interface Props {
	words: WealthWords
}

let { words }: Props = $props()
</script>

<!-- The chart's text equivalent: every column's date, net and account string, exactly as the CLI stated them. -->
<div class="sr-only">
<table data-wealth-table>
	<caption>{words.summary}</caption>
	<thead>
		<tr>
			<th scope="col">Date</th>
			<th scope="col">Net worth</th>
			<th scope="col">Accounts</th>
		</tr>
	</thead>
	<tbody>
		{#each words.rows as row (row.date)}
			<tr>
				<th scope="row">{row.date}</th>
				<td>{row.net}</td>
				<td>
					{#each row.parts as part (part.label)}
						<span>{part.label}: {part.amount}</span>
					{/each}
				</td>
			</tr>
		{/each}
	</tbody>
</table>
</div>
