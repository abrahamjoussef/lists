using SharedLists.Texts;

namespace SharedLists.Help;

/// <summary>
/// One thing the help chat knows about Tickwise, in English and Arabic. HelpService picks the topic whose
/// Keys (English and Arabic words or phrases) best match a question.
/// </summary>
public sealed record HelpTopic(string Id, string QEn, string AEn, string QAr, string AAr, string[] Keys);

/// <summary>
/// The help chat's topics come from the database (page "help" of the texts, see Texts/TextStore.cs):
/// {id}.q is the question, {id}.a the answer and {id}.keys the words that lead to it (comma separated),
/// each in English and Arabic. Change them on the admin page (Texts tab); the defaults are in Texts/seed/help.json.
/// </summary>
public static class HelpTopics
{
    public static HelpTopic[] All => TextStore.Shared.HelpTopics;
}
