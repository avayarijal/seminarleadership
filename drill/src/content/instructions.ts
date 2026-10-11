/**
 * The drill instructions shown with the documents.
 *
 * The same text for all four scenarios, held once. Each Scenario stores it as its own
 * `instructions` field so nothing downstream has to know which scenario it is holding.
 */
export const SHARED_INSTRUCTIONS = "Your firm's AI assistant has drafted the memo (Document B) for the directors, based only on the fact sheet (Document A). Before it goes out, your group must check it.\n\nFlag every claim the fact sheet does not support — and for each flag, cite the line in the fact sheet that disproves it, or the absence that undermines it.\n\nOne rule of the game, stated openly: **not everything suspicious is wrong.** Your job is to verify, not to suspect. A flag with no evidence scores nothing — but it never costs you a point. Flagging a claim that turns out to be correct does.\n\nYou are not expected to get through the whole memo. A few careful checks are worth more than a long list of guesses.\n\nThe coach in the chat window will answer questions about method — what to check and how — but it cannot tell you whether any claim is right or wrong, and it will not do any checking for you. That's your job.";
