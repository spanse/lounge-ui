using Xunit;

namespace Lounge.UnitTests;

/// <summary>Tests that change the plugin's settings. There is one set of settings for all of them, so they take turns.</summary>
[CollectionDefinition("settings")]
public sealed class SettingsTests;
