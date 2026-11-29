using Microsoft.Data.SqlClient;

namespace SharedLists.Data;

/// <summary>
/// The free Azure SQL database pauses when nobody has used it for a while and takes up to a minute
/// to wake. Opening a connection retries through that (and other brief outages) instead of failing.
/// </summary>
public static class SqlRetry
{
    public static readonly SqlRetryLogicBaseProvider Provider = SqlConfigurableRetryFactory.CreateExponentialRetryProvider(
        new SqlRetryLogicOption
        {
            NumberOfTries = 6,
            DeltaTime = TimeSpan.FromSeconds(2),
            MaxTimeInterval = TimeSpan.FromSeconds(20),
        });
}
