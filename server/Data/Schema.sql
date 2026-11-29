-- Shared Lists: one row per document. Path is the full address, e.g. ulists/{owner}/items/{id};
-- Parent is the collection it sits in (ulists/{owner}/items) and DocId its last segment.
IF OBJECT_ID('dbo.Documents') IS NULL
BEGIN
    CREATE TABLE dbo.Documents (
        Id        bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_Documents PRIMARY KEY CLUSTERED,
        Path      nvarchar(800) NOT NULL,
        Parent    nvarchar(800) NOT NULL,
        DocId     nvarchar(400) NOT NULL,
        Data      nvarchar(max) NOT NULL CONSTRAINT CK_Documents_Json CHECK (ISJSON(Data) = 1),
        UpdatedAt datetime2(3)  NOT NULL CONSTRAINT DF_Documents_UpdatedAt DEFAULT SYSUTCDATETIME()
    );
    CREATE UNIQUE INDEX UX_Documents_Path ON dbo.Documents (Path);
    CREATE INDEX IX_Documents_Parent ON dbo.Documents (Parent) INCLUDE (DocId);
END

-- Accounts. Imported accounts keep the uid they had on the app's previous host, so every path above still matches.
IF OBJECT_ID('dbo.Users') IS NULL
BEGIN
    CREATE TABLE dbo.Users (
        Uid          nvarchar(128) NOT NULL CONSTRAINT PK_Users PRIMARY KEY,
        Email        nvarchar(320) NOT NULL,
        DisplayName  nvarchar(200) NOT NULL,
        PasswordHash nvarchar(400) NOT NULL,
        CreatedAt    datetime2(3)  NOT NULL
    );
    CREATE UNIQUE INDEX UX_Users_Email ON dbo.Users (Email);
END

-- Sign-in sessions: only a SHA-256 of each token is stored.
IF OBJECT_ID('dbo.Sessions') IS NULL
BEGIN
    CREATE TABLE dbo.Sessions (
        TokenHash binary(32)    NOT NULL CONSTRAINT PK_Sessions PRIMARY KEY,
        Uid       nvarchar(128) NOT NULL CONSTRAINT FK_Sessions_Users REFERENCES dbo.Users (Uid) ON DELETE CASCADE,
        CreatedAt datetime2(3)  NOT NULL CONSTRAINT DF_Sessions_CreatedAt DEFAULT SYSUTCDATETIME(),
        ExpiresAt datetime2(3)  NOT NULL
    );
    CREATE INDEX IX_Sessions_Uid ON dbo.Sessions (Uid);
END

IF OBJECT_ID('dbo.PasswordResets') IS NULL
    CREATE TABLE dbo.PasswordResets (
        TokenHash binary(32)    NOT NULL CONSTRAINT PK_PasswordResets PRIMARY KEY,
        Uid       nvarchar(128) NOT NULL CONSTRAINT FK_PasswordResets_Users REFERENCES dbo.Users (Uid) ON DELETE CASCADE,
        ExpiresAt datetime2(3)  NOT NULL
    );
